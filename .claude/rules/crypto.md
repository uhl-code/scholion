---
paths:
  - "packages/crypto/**"
---

# Cryptography rules

Spec: [encryption.md](../../docs/tech/encryption.md); decision: [ADR-0012](../../docs/decisions/0012-encryption.md).

- Use only Web Crypto (AES-256-GCM, HKDF-SHA-256, HMAC-SHA-256, `getRandomValues`) and the one Argon2id build chosen in ADR-0012. Never implement a primitive, a mode or a padding scheme yourself beyond what encryption.md specifies.
- The suite-1 format is exactly as specified: per-file HKDF key from a random 32-byte salt, STREAM segments with counter and last-segment flag, key commitment checked before any decryption, associated data binding project ID, file kind and logical name. Any change is a new suite with an ADR, a migration and new test vectors.
- Keys are non-extractable `CryptoKey` objects wherever the API allows; raw key bytes are overwritten right after import; nothing secret goes to logs, errors, telemetry-like diagnostics, `postMessage` to other origins, or storage outside the key files (`.scholion/keys/`).
- Compare secrets and tags only through Web Crypto verification or a constant-time helper; never with `===` on strings.
- Enforce minimum Argon2id parameters on unlock; never accept weaker parameters from a file.
- Refuse unknown suites, malformed headers and unauthenticated key changes with a typed error and a clear user message; never fall back to plaintext.
- Every change ships with known-answer tests, property tests for tampering, and keeps the Python reference decryptor green (`pnpm crypto:reference`, in CI too): when the format changes, change encryption.md first and the decryptor from that text, never from the TypeScript code; ask the `security-reviewer` subagent before marking the task done.
