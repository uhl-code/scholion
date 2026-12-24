// The known answers in fixtures/crypto/ (its README names the sources) and those of two RFCs.
import keyFiles from '../../../../fixtures/crypto/key-files.json?raw';
import passphrase from '../../../../fixtures/crypto/passphrase.json?raw';
import suite1 from '../../../../fixtures/crypto/suite-1.json?raw';
import wycheproof from '../../../../fixtures/crypto/wycheproof/aes_gcm_test.json?raw';
import { fromHex as hex, toHex } from '../bytes.ts';
import type { FileKind } from '../envelope.ts';
import type { KeyFile } from '../key-file.ts';
import type { Bytes } from '../result.ts';

export { hex, toHex };

export interface AeadVector {
  readonly tcId: number;
  readonly comment: string;
  readonly key: string;
  readonly iv: string;
  readonly aad: string;
  readonly msg: string;
  readonly ct: string;
  readonly tag: string;
  readonly result: 'valid' | 'invalid';
}

interface AeadGroup {
  readonly keySize: number;
  readonly ivSize: number;
  readonly tagSize: number;
  readonly tests: readonly AeadVector[];
}

/** Wycheproof's vectors for what suite 1 uses: 256-bit keys, 96-bit nonces, 128-bit tags. */
export const AES_256_GCM: readonly AeadVector[] = (
  JSON.parse(wycheproof) as { readonly testGroups: readonly AeadGroup[] }
).testGroups
  .filter(({ keySize, ivSize, tagSize }) => keySize === 256 && ivSize === 96 && tagSize === 128)
  .flatMap(({ tests }) => tests);

export interface Suite1Vector {
  readonly comment: string;
  readonly projectKey: string;
  readonly epoch: number;
  readonly salt: string;
  readonly noncePrefix: string;
  readonly projectId: string;
  readonly kind: FileKind;
  readonly name: string;
  readonly content: { readonly hex: string } | { readonly counting: number };
  readonly commitment: string;
  readonly paddedLength: number;
  readonly fileLength: number;
  readonly fileSha256: string;
  readonly file?: string;
}

export const SUITE_1 = JSON.parse(suite1) as readonly Suite1Vector[];

export function contentOf({ content }: Suite1Vector): Bytes {
  if ('hex' in content) return hex(content.hex);
  const bytes = new Uint8Array(content.counting);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = index % 251;
  return bytes;
}

interface PassphraseVectors {
  /** All characters of one version, and those that normalization changes or moves. */
  readonly unicode: Readonly<
    Record<'assigned' | 'normalized', { readonly count: number; readonly sha256: string }>
  >;
  readonly normalization: readonly {
    readonly comment: string;
    readonly typed: string;
    readonly utf8: string;
  }[];
  readonly argon2id: readonly {
    readonly comment: string;
    readonly typed: string;
    readonly utf8: string;
    readonly salt: string;
    readonly memoryKiB: number;
    readonly passes: number;
    readonly lanes: number;
    readonly key: string;
  }[];
}

export const {
  unicode: UNICODE_15_1,
  normalization: PASSPHRASES,
  argon2id: ARGON2ID,
} = JSON.parse(passphrase) as PassphraseVectors;

export interface KeyFileVector {
  readonly comment: string;
  readonly projectId: string;
  readonly projectKey: string;
  readonly passphrase: string;
  readonly passphraseKey: string;
  readonly recoveryKey: string;
  readonly recoveryKeyText: string;
  readonly keyFile: { readonly name: string; readonly content: KeyFile };
  readonly keyIdentifier: string;
  readonly attachment: { readonly content: string; readonly name: string };
}

export const KEY_FILES = JSON.parse(keyFiles) as readonly KeyFileVector[];

/** RFC 5869, appendix A.1 to A.3: the test cases with SHA-256. */
export const HKDF_SHA_256 = [
  {
    name: 'A.1',
    ikm: '0b'.repeat(22),
    salt: '000102030405060708090a0b0c',
    info: 'f0f1f2f3f4f5f6f7f8f9',
    okm: '3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865',
  },
  {
    name: 'A.2',
    ikm: range(0x00, 80),
    salt: range(0x60, 80),
    info: range(0xb0, 80),
    okm:
      'b11e398dc80327a1c8e7f78c596a49344f012eda2d4efad8a050cc4c19afa97c' +
      '59045a99cac7827271cb41c65e590e09da3275600c2f09b8367793a9aca3db71' +
      'cc30c58179ec3e87c14c01d5c1f3434f1d87',
  },
  {
    name: 'A.3',
    ikm: '0b'.repeat(22),
    salt: '',
    info: '',
    okm: '8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8',
  },
] as const;

/** RFC 4231, sections 4.2 to 4.8; case 5 gives only the first 128 bits. */
export const HMAC_SHA_256 = [
  {
    name: 'case 1',
    key: '0b'.repeat(20),
    data: ascii('Hi There'),
    mac: 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7',
  },
  {
    name: 'case 2',
    key: ascii('Jefe'),
    data: ascii('what do ya want for nothing?'),
    mac: '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
  },
  {
    name: 'case 3',
    key: 'aa'.repeat(20),
    data: 'dd'.repeat(50),
    mac: '773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe',
  },
  {
    name: 'case 4',
    key: range(0x01, 25),
    data: 'cd'.repeat(50),
    mac: '82558a389a443c0ea4cc819899f2083a85f0faa3e578f8077a2e3ff46729665b',
  },
  {
    name: 'case 5',
    key: '0c'.repeat(20),
    data: ascii('Test With Truncation'),
    mac: 'a3b6167473100ee06e0c796c2955552b',
  },
  {
    name: 'case 6',
    key: 'aa'.repeat(131),
    data: ascii('Test Using Larger Than Block-Size Key - Hash Key First'),
    mac: '60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54',
  },
  {
    name: 'case 7',
    key: 'aa'.repeat(131),
    data: ascii(
      'This is a test using a larger than block-size key and a larger than block-size data. ' +
        'The key needs to be hashed before being used by the HMAC algorithm.',
    ),
    mac: '9b09ffa71b942fcb27635fbcd5b0e944bfdc63644f0713938a7f51535c3a35e2',
  },
] as const;

function range(first: number, count: number): string {
  return toHex(Uint8Array.from({ length: count }, (_, index) => first + index));
}

function ascii(text: string): string {
  return toHex(new TextEncoder().encode(text));
}
