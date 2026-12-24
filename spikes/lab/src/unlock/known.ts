// A project that does not exist: its key files and what follows from them, computed in Python
// (cryptography, argon2-cffi) from docs/tech/encryption.md, so that a device proves the format too.
import type { KeyFile } from '@scholion/crypto';

export const PROJECT_ID = 'prj-0000lab0';
export const PASSPHRASE = 'correct horse battery staple';
/** Of the project key in both files. */
export const KEY_IDENTIFIER = '0c3b8f2ccbe06d744ca6f1bf3af61f50b573d475913ad8680c8e334a5c37fb2d';
export const SALT = '101112131415161718191a1b1c1d1e1f';

const format = { format: 'scholion-keys', formatVersion: 1, epoch: 0 } as const;
const work = { memoryKiB: 65_536, lanes: 1, salt: SALT, revision: 1 };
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
        'f8d98cda0cee5b3b01f17999545694c82365f3ab636a3075811a12fdca384e0e71b9f30241c21749e189cdb206368112',
    },
    mac: '131bf813b221ebcd21e039475a30e0eeba153aa3906e79efb91bce84733644bf',
  },
  {
    ...format,
    recoveryKey,
    passphrase: {
      ...work,
      passes: 10,
      nonce,
      wrappedKey:
        '9c619a45128cc3a3b93e9bc149d2af806d4bb91ce5b762765d8ec06aa4d6c61fc9abd1dcc53a812d3d6ac56fe9fb3182',
    },
    mac: '0e88f803a86f80ad3f62bc68331350cc263e5099ec44810354d050582c9fd894',
  },
];

export interface Derivation {
  readonly memoryKiB: number;
  readonly passes: number;
  /** One zero byte under the derived key and a nonce of zeros: nobody can read the key itself. */
  readonly sealed: string;
}

/** About the same wait, but twice the memory for whoever tries passphrases (ADR-0012, M00-09f). */
export const DERIVATIONS: readonly Derivation[] = [
  { memoryKiB: 65_536, passes: 10, sealed: '14455e69fc3b7031e0de37c7b4a2b26573' },
  { memoryKiB: 131_072, passes: 5, sealed: 'df54548d7f21a256490581c50d35eea936' },
];
