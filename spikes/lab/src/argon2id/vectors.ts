// Inputs with known Argon2id tags. The first is the test vector of RFC 9106, section 5.3; it has a
// secret and associated data, which not every build can take. The others have neither, as the
// app's use of Argon2id has neither (docs/tech/encryption.md); their tags come from Node's
// crypto.argon2Sync (OpenSSL), which config/argon2id-vectors.test.ts checks against the RFC's vector.

export interface Argon2idInput {
  readonly password: Uint8Array;
  readonly salt: Uint8Array;
  readonly memoryKiB: number;
  readonly passes: number;
  readonly lanes: number;
  readonly tagLength: number;
  readonly secret?: Uint8Array;
  readonly associatedData?: Uint8Array;
}

export interface Vector {
  readonly name: string;
  readonly input: Argon2idInput;
  /** Lower-case hexadecimal. */
  readonly tag: string;
}

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
/** 00 01 02 … 0f */
const salt = Uint8Array.from({ length: 16 }, (_, index) => index);

export const RFC_9106: Vector = {
  name: 'RFC 9106, section 5.3',
  input: {
    password: new Uint8Array(32).fill(1),
    salt: new Uint8Array(16).fill(2),
    secret: new Uint8Array(8).fill(3),
    associatedData: new Uint8Array(12).fill(4),
    memoryKiB: 32,
    passes: 3,
    lanes: 4,
    tagLength: 32,
  },
  tag: '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659',
};

export const SMALL_VECTORS: readonly Vector[] = [
  {
    name: 'one character, one lane',
    input: { password: utf8('x'), salt, memoryKiB: 256, passes: 2, lanes: 1, tagLength: 32 },
    tag: '4fed6b8a3d38b96b1d35a4f8440116250b423d54d6f8f95f859b956b621aaa33',
  },
  {
    name: 'beyond ASCII, four lanes',
    input: {
      password: utf8('pässword ẞ 密码'),
      salt,
      memoryKiB: 32,
      passes: 3,
      lanes: 4,
      tagLength: 32,
    },
    tag: 'f989ea2524b6c7c442618da0bd725c1ae17dfdcef13c5b4d46c44b7fe1880d5b',
  },
];

/** What an encrypted project was to take at least, before M00-09i gave it 128 MiB (ADR-0012). */
export const UNLOCK: Vector = {
  name: 'unlock: 64 MiB, 3 passes, 1 lane',
  input: {
    password: utf8('correct horse battery staple'),
    salt,
    memoryKiB: 64 * 1024,
    passes: 3,
    lanes: 1,
    tagLength: 32,
  },
  tag: '0d1a3c6523c8f06e4e0af9c515aa5b5448cfebd6838f2d52c3d8b6ef8ddc3c2e',
};
