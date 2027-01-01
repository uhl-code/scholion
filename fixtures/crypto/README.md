# Test vectors for the encryption

Known answers for `packages/crypto` ([encryption.md](../../docs/tech/encryption.md)), read by `packages/crypto/src/testing/vectors.ts` and checked in Node and in every browser engine.

| File | What | From |
|---|---|---|
| `wycheproof/aes_gcm_test.json` | AES-GCM, valid and manipulated ciphertexts | [C2SP/wycheproof](https://github.com/C2SP/wycheproof), `testvectors_v1/aes_gcm_test.json` at commit `cb2308fa39a7451e03405ef4796d62dc9924d82d`, unchanged (SHA-256 `985e5ecc172e181eaf49e89508b9470dcf478002eb7e8559c707eb42dc97dfe7`) |
| `suite-1.json` | Whole files of suite 1 with every intermediate value | Computed for this repository (below) |
| `passphrase.json` | The characters of Unicode 15.1, typed passphrases, their bytes and the keys that Argon2id gives | Computed for this repository (below) |
| `key-files.json` | The key files of three projects with every intermediate value, recovery keys as text, key identifiers and attachment names | Computed for this repository (below) |

The vectors of RFC 5869 (HKDF) and RFC 4231 (HMAC) are short and stand in `packages/crypto/src/testing/vectors.ts`.

The reference decryptor (`packages/crypto/reference/`, M00-09d), written later and from encryption.md alone, computes everything in the three files made for this repository again; `pnpm crypto:reference` runs it, in CI too. Only the two tables of `unicode` need a Python with Unicode 15.1, which is 3.13, and are left out with any other.

## `suite-1.json`

Computed on 2026-12-23 in Python (`cryptography` 50.0.1, `hmac`) by a script written from the text of encryption.md and sharing nothing with the TypeScript code, so the two check each other. All values are hexadecimal unless named otherwise.

- `projectKey`, `epoch`, `salt`, `noncePrefix`, `projectId`, `kind`, `name`: the inputs. The salts are patterns; a real file has random ones.
- `content`: `{ "hex": … }`, or `{ "counting": n }` for n bytes of which byte i is i mod 251.
- `commitmentKey`, `commitment`, `fileKey`, `paddedLength` and `segments` (numbers), `associatedData` (the same for every segment), `firstNonce`, `lastNonce`: the intermediate values.
- `fileLength` (a number), `fileSha256`, and for short files `file`: the result.

These values never change: a suite is fixed once it exists, and another format gets a new number and vectors of its own.

## `passphrase.json`

Computed on 2026-12-24 in Python 3.13 (`unicodedata`, which has Unicode 15.1, and Argon2id of `cryptography` 50.0.1, which is OpenSSL's 4.0.2) by a script that follows the rules of encryption.md and shares nothing with the TypeScript code. The Argon2id keys are from 2027-01-01, when the memory changed to 128 MiB (M00-09i, OpenSSL 4.1.1), by a script that first computed the earlier ones again. A test in `scripts/` computes the keys again with the OpenSSL of Node, which also computes the test vector of RFC 9106.

- `unicode`: number (`count`) and SHA-256 of a list with one line for each code point, in ascending order, without a line break at the end. `assigned` lists every code point that Unicode 15.1 assigns, without surrogates, in lower-case hexadecimal. `normalized` lists those with a combining class or a normal form of their own, as `<code point>=<NFC>=<NFD>`, code points in hexadecimal with spaces between them.
- `normalization`: `typed`, the text as a keyboard gives it, and `utf8`, its bytes for Argon2id in hexadecimal.
- `argon2id`: the same two, `salt` (hexadecimal), the parameters `memoryKiB`, `passes` and `lanes` (numbers), and `key`, the 32 bytes of the AES-256-GCM key.

## `key-files.json`

Computed on 2026-12-24 in Python 3.13 (`cryptography` 50.0.1, `hashlib`, `hmac`) by a script written from the text of encryption.md and sharing nothing with the TypeScript code; what depends on Argon2id's parameters again on 2027-01-01 for 128 MiB (M00-09i), in the same way. Bytes are hexadecimal.

- `projectId`, `projectKey`, `passphrase` (in its normalized form) and `recoveryKey`: the inputs. Salts and nonces are patterns; a real file has random ones.
- `passphraseKey`, `recoveryWrappingKey` and `associatedData`: the intermediate values.
- `keyFile`: its `name` inside `.scholion/` and its `content`.
- `recoveryKeyText`: the recovery key as the user sees it.
- `keyIdentifier`, and `attachment` with `content` and the `name` of its file.

## Licences

`wycheproof/` is Apache-2.0 ([its licence](wycheproof/LICENSE)), test data that never ships. Everything else here: MPL-2.0 like the rest of the repository's code and test data.
