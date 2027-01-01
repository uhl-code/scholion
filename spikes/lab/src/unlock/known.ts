// A project that does not exist: its key files and what follows from them, computed in Python
// (cryptography, argon2-cffi) from docs/tech/encryption.md, so that a device proves the format too.
import type { KeyFile } from '@scholion/crypto';

export const PROJECT_ID = 'prj-0000lab0';
export const PASSPHRASE = 'correct horse battery staple';
/** Of the project key in both files. */
export const KEY_IDENTIFIER = '0c3b8f2ccbe06d744ca6f1bf3af61f50b573d475913ad8680c8e334a5c37fb2d';
export const SALT = '101112131415161718191a1b1c1d1e1f';

const format = { format: 'scholion-keys', formatVersion: 1, epoch: 0 } as const;
const work = { memoryKiB: 131_072, lanes: 1, salt: SALT, revision: 1 };
const nonce = '000102030405060708090a0b';
const recoveryKey = {
  revision: 1,
  nonce: '0c0d0e0f1011121314151617',
  wrappedKey:
    '0401343f37cee65fc1d8ffab2e6f980300276cf65cb74ef8c6802bc0c501bd77a69627575079e9a92c1ad74375517a13',
};

/** The same key wrapped twice, by the passes that the passphrase costs. */
export const KEY_FILES: readonly KeyFile[] = [
  {
    ...format,
    recoveryKey,
    passphrase: {
      ...work,
      passes: 3,
      nonce,
      wrappedKey:
        '642fcd41e931d8f566baf848d6f3dec8d482159c97ccc594245e6635473c3461c6b0b56f246041bcfbc3b943647b0a9f',
    },
    mac: 'd9eefad280782bbbee27013fac14abd6132467a5a3c06c7e2e842d433f567016',
  },
  {
    ...format,
    recoveryKey,
    passphrase: {
      ...work,
      passes: 5,
      nonce,
      wrappedKey:
        '6e03c97f056b87251f768bb8acd8f108b9222eda04d820132e029ad19d30f20a74fb3e8b163a92c16c598d73f5556707',
    },
    mac: '40408a13e4be4c19056221a5569746602859d827a23c6e1c9ab63cfd578df447',
  },
];

export interface Derivation {
  readonly memoryKiB: number;
  readonly passes: number;
  /** One zero byte under the derived key and a nonce of zeros: nobody can read the key itself. */
  readonly sealed: string;
}

/** About the same wait, but twice the memory for whoever tries passphrases (ADR-0012, M00-09i). */
export const DERIVATIONS: readonly Derivation[] = [
  { memoryKiB: 65_536, passes: 10, sealed: '14455e69fc3b7031e0de37c7b4a2b26573' },
  { memoryKiB: 131_072, passes: 5, sealed: 'df54548d7f21a256490581c50d35eea936' },
];
