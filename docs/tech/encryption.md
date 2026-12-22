# Encryption

Users can protect a project with strong encryption so that nobody can read it without their passphrase — not someone who takes the laptop, not the cloud that syncs the folder, not anyone listening on the network, and not someone who records data today to break it with future computers. Decision: [ADR-0012](../decisions/0012-encryption.md). Features: ENC-01…ENC-10 in the [feature catalog](../product/feature-catalog.md#enc--encryption).

## What it protects against

| Attacker or event | Protected | How |
|---|---|---|
| Someone gets the device, the disk or a forensic copy while the project is locked (theft, repair shop, seizure) | Yes | All project data on disk is encrypted; keys exist only in memory while unlocked |
| Sync or cloud provider, anyone with access to the synced folder, a leaked backup or archive | Yes | Synced files, backups and archives contain only ciphertext and wrapped keys |
| Eavesdropper on Wi-Fi or at the internet provider | Yes | HTTPS only; project content is additionally encrypted before it leaves the device |
| Recording data now to decrypt it later with a quantum computer | Yes at rest; in transit where the browser negotiates post-quantum TLS | At rest only 256-bit symmetric cryptography; hybrid post-quantum key exchange in transit (see below) |
| Tampering with files in a synced folder (changing, swapping, truncating, replaying) | Detected | Authenticated encryption bound to project, file kind and name; key-change detection |
| Malware, a keylogger or a malicious browser extension on an unlocked device | **No** | Nothing in an app can defend against a compromised device; the help article says so |
| Someone using the device while the project is unlocked | Partly | Auto-lock after inactivity and "Lock now" |
| Forgotten passphrase and lost recovery key | **No recovery** | By design there is no backdoor; the setup flow makes this unmissable |

Metadata stays visible to whoever holds the files: that a project exists, the number of files, their approximate sizes (padded) and modification times, and random device and peer IDs in file names. Titles, text, sources, notes and attachment names are never visible.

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
- **Calibration**, when a passphrase is set: one run with 3 passes in a fresh worker; a third of its derivation counts as the time per pass, the rest as fixed; the number of passes is the largest whose unlock, from starting the worker to its answer, stays within 1.0 s, but at least 3 and at most 10. Ten take about one second on the reference phone (extrapolated in ADR-0012, measured in M00-09d). The ceiling is there because a project is unlocked on all of its author's devices: one second on a fast tablet would be more than two on the phone.
- **Limits on unlock**, checked before the worker starts: m exactly 64 MiB, p exactly 1, t a whole number from 3 to 32 (about 3 s on the reference phone), salt exactly 16 bytes. Anything else is refused with an error of its own, not as a wrong passphrase.

There is no weaker fallback (no PBKDF2): where Argon2id cannot run, encryption cannot be enabled. The app needs WebAssembly anyway.

Keys are held as **non-extractable `CryptoKey` objects** wherever the API allows it: the project key is unwrapped directly into a non-extractable HKDF key, all subkeys are derived non-extractable. Even a script injected into the page could not copy the keys out for later use. Raw bytes that must exist briefly — the Argon2id output, and the project key while it is wrapped for a new or changed unlock method — are overwritten immediately afterwards. What the Argon2id build itself leaves in its memory (the block the key follows from, part of a long passphrase) cannot be overwritten; it goes when its worker ends, right after the derivation.

## Keys

```
Project key (256-bit, random, one per project)
├── wrapped by: passphrase      Argon2id(passphrase, salt, params) → AES-256-GCM key
├── wrapped by: recovery key    256-bit random → HKDF → AES-256-GCM key
├── wrapped by: passkey         WebAuthn PRF output → HKDF → AES-256-GCM key      (optional, per authenticator)
└── wrapped by: OS keychain     key kept in the system keychain by the desktop app  (optional, per device)

Project key → HKDF subkeys: file encryption (per file, with a random 32-byte salt) · file names · key commitment · search index
```

- **Passphrase and recovery key are both required** when encryption is turned on. The recovery key is 256 random bits shown once as 52 characters of Crockford base32 in groups of four plus a checksum, offered for download, printing (with QR code) or copying. Setup continues only after the user types back its last group.
- **Passphrase quality**: estimated locally (zxcvbn-ts with the language packs of the UI languages); the minimum is an estimated 10¹⁰ guesses. A "Suggest a passphrase" button generates six random words from a word list in the UI language (English: EFF large word list; licences of other lists verified in M01).
- **Passkey unlock (ENC-07)** uses the WebAuthn PRF extension. Support in 2026 covers Chrome and Edge (with Google Password Manager, iCloud Keychain, Windows Hello since the February 2026 Windows 11 update, and security keys), Safari 18+ with iCloud Keychain, Firefox 139+ (macOS) and 148+ (Windows), and password managers such as 1Password and Proton Pass. Passkeys are bound to the website's domain, so this method is offered only once the final domain exists (D-04).
- **Wrapped keys** live in `.scholion/keys.json`, each with its method, parameters and a random nonce. The wrapping uses the project ID, the method and the parameters as associated data, so parameters cannot be weakened unnoticed; on unlock the app also enforces the minimum Argon2id parameters, and a maximum, because the associated data is checked only after the derivation, which a tampered file could otherwise make endless (the limits: [above](#cryptography)).
- **Changing the passphrase** asks for the current one (or the recovery key) and re-wraps the project key; no file changes. **Re-keying** (new project key, ENC-08) re-encrypts every file; old copies elsewhere (other devices' sync history, older backups) stay readable with the old key, and the dialog says so.
- **Key-change detection (ENC-08)**: every device remembers the commitment of the project key it unlocked (trust on first use). A synced `keys.json` with a different project key is accepted only together with a key-change record authenticated with the previous key; otherwise the app refuses it and warns — this stops an attacker with folder access from slipping in a key they know.

## File format (suite 1)

Every file an encrypted project writes — update files, snapshots, attachments, pending change sets, the mirror map, a persisted search index, backups — uses one envelope:

```
plaintext header   magic "SCHL" · format version · suite = 1 · key epoch · 32-byte file salt · 7-byte nonce prefix · 32-byte key commitment
segments           AES-256-GCM per 64 KiB segment; nonce = prefix ‖ 32-bit segment counter ‖ last-segment flag
associated data    header ‖ project ID ‖ file kind ‖ logical name
first segment      starts with the metadata record (kind, peer, counter, version vector, plaintext length, checksum), then the payload
padding            Padmé padding of the plaintext before encryption
```

- The per-file key is HKDF(project key, file salt). The segment scheme is the STREAM construction used by Tink's AES-GCM-HKDF streaming AEAD and by the payload of the age format; it rejects reordered, dropped, duplicated or truncated segments.
- The key commitment (HMAC under a subkey) is checked before decryption, so a file can decrypt under exactly one key.
- Binding the project ID, kind and name means a file moved or swapped into another place fails to decrypt.
- Suite 0 means "not encrypted" and has the same header without salt and commitment. Every reader rejects unknown suites with a clear message; a future suite is added through a new ADR and a migration.
- The format is documented completely here so that an independent program can decrypt a project; CI proves it with a reference implementation in Python (see Tests).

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
    └── blobs/<name-hmac>   encrypted attachments, named by HMAC(name key, SHA-256 of content)
```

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

- **Known-answer tests**: AES-GCM (Wycheproof), HKDF (RFC 5869), HMAC (RFC 4231), Argon2id (vectors from OpenSSL, which itself computes the vector of RFC 9106; hash-wasm takes no associated data, ADR-0012), plus fixed vectors for suite 1.
- **Independent decryption**: CI decrypts an encrypted sample project with a reference implementation in Python (`cryptography`, `argon2-cffi`) written only from this document.
- **Property tests**: round trip for random contents and segment boundaries; any changed bit, swapped, truncated, reordered, duplicated or replayed segment or file is rejected; a wrong key is rejected; salts and nonces never repeat across 10⁶ files; weakened, oversized and fractional Argon2id parameters are rejected (2, 33, 2³², 2³² + 3 and 3.5 passes among them); the calibration chooses 3 to 10 passes; a `keys.json` with an unauthenticated key change is refused.
- **No plaintext on disk** (e2e): create an encrypted project, write marker text into every object type, attach a PDF, close; scan every stored byte (OPFS, folder, backups, archive) — the markers and the PDF's hash must not appear.
- **Flows** (e2e, all viewports): set up with recovery key, lock, auto-lock, unlock with passphrase and with recovery key, change passphrase, re-key, turn off; passkey unlock with a virtual authenticator.
- **Budgets**: unlock ≤ 1.5 s on the reference phone with 10 passes, the most the calibration sets; encrypting an update file ≤ 2 ms; opening an encrypted 100-page project ≤ 1.2 s warm.
- **Review**: every change in `packages/crypto` gets the `security-reviewer` subagent; an external review before 1.0 if a free route exists (M12-06).

## References (verified 2026-11-25)

- Post-quantum key agreement support in browsers and at Cloudflare: https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-support/ and https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-cloudflare-products/
- WebAuthn PRF support by platform (last updated September 2026): https://www.corbado.com/blog/passkeys-prf-webauthn
- age format with post-quantum recipients: https://github.com/FiloSottile/age and its TypeScript implementation https://jsr.io/@age/age-encryption
- Argon2 (RFC 9106): https://www.rfc-editor.org/rfc/rfc9106
