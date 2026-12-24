import { describe, expect, it } from 'vitest';
// The file that Vite bundles; Node resolves the package to another one.
import bundled from 'hash-wasm/dist/index.esm.js?raw';
import manifest from 'hash-wasm/package.json?raw';
import { stretch } from './argon2id.ts';
import { ARGON2ID, hex, toHex } from './testing/vectors.ts';

describe('hash-wasm', () => {
  it.each(ARGON2ID)(
    'ENC-01: derives the key that OpenSSL derives: $comment',
    async ({ utf8, salt, key, ...work }) => {
      expect(toHex(await stretch(hex(utf8), { ...work, salt: hex(salt) }))).toBe(key);
    },
    30_000,
  );

  it('ENC-01: is bundled from the file whose modules the next test pins', () => {
    // What Vite goes by: `exports` or `browser` would come before `module`.
    const { module, exports, browser } = JSON.parse(manifest) as Record<string, unknown>;
    expect({ module, exports, browser }).toEqual({ module: 'dist/index.esm.js' });
  });

  // Its release does not prove that its WebAssembly comes from its source. These two were rebuilt
  // from it (ADR-0012); an update that changes them has to be rebuilt in the same way.
  it.each([
    ['argon2', '7a25eff94eb7bc559acb7305d8352ed24470670a9ae653d79d86f92f8a395c3d'],
    ['blake2b', '2aa7f33c4ece502997304672bc8defa348a7a30ef9a191e8648d317830e50afd'],
  ])('ENC-01: ships the %s module that was rebuilt from its source', async (name, sha256) => {
    const modules = [
      ...bundled.matchAll(/var name(\$\w+) = "(\w+)";\s*var data\1 = "([\w+/=]+)";/gu),
    ].filter((match) => match[2] === name);
    expect(modules).toHaveLength(1);
    const wasm = Uint8Array.from(atob(modules[0]?.[3] ?? ''), (char) => char.charCodeAt(0));
    expect(toHex(await crypto.subtle.digest('SHA-256', wasm))).toBe(sha256);
  });
});
