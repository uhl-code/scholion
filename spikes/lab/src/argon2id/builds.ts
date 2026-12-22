// The Argon2id implementations under comparison (M00-09a, ADR-0012) behind one function each; only
// the worker imports this file. Every build loads by itself, so that a worker fetches only its own.
import type { BuildName } from './protocol.ts';
import type { Argon2idInput } from './vectors.ts';

export type Derive = (input: Argon2idInput) => Uint8Array | Promise<Uint8Array>;

const instantiate = (
  url: string,
  imports: WebAssembly.Imports,
): Promise<WebAssembly.WebAssemblyInstantiatedSource> =>
  WebAssembly.instantiateStreaming(fetch(url), imports);

function refuseKeyed(name: BuildName, { secret, associatedData }: Argon2idInput): void {
  if (secret !== undefined || associatedData !== undefined) {
    throw new RangeError(`${name} takes no secret with associated data`);
  }
}

/** Fetches, compiles and starts a build. */
export const LOAD: Readonly<Record<BuildName, () => Promise<Derive>>> = {
  'hash-wasm': async () => {
    const { argon2id } = await import('hash-wasm');
    return (input) => {
      refuseKeyed('hash-wasm', input);
      return argon2id({
        password: input.password,
        salt: input.salt,
        memorySize: input.memoryKiB,
        iterations: input.passes,
        parallelism: input.lanes,
        hashLength: input.tagLength,
        outputType: 'binary',
      });
    };
  },
  argon2id: async () => {
    const [{ default: setup }, { default: simd }, { default: plain }] = await Promise.all([
      import('argon2id/lib/setup.js'),
      import('argon2id/dist/simd.wasm?url&no-inline'),
      import('argon2id/dist/no-simd.wasm?url&no-inline'),
    ]);
    const compute = await setup(
      (imports) => instantiate(simd, imports),
      (imports) => instantiate(plain, imports),
    );
    return (input) =>
      compute({
        password: input.password,
        salt: input.salt,
        memorySize: input.memoryKiB,
        passes: input.passes,
        parallelism: input.lanes,
        tagLength: input.tagLength,
        ...(input.secret === undefined ? {} : { secret: input.secret }),
        ...(input.associatedData === undefined ? {} : { ad: input.associatedData }),
      });
  },
  '@phi-ag/argon2': async () => {
    const [{ default: Argon2 }, { default: wasm }] = await Promise.all([
      import('@phi-ag/argon2'),
      // By path: the package offers the file as `@phi-ag/argon2/argon2.wasm`, but dependency-cruiser's
      // resolver does not find an exact entry of `exports` once a Vite query follows it.
      import('../../node_modules/@phi-ag/argon2/dist/argon2.wasm?url&no-inline'),
    ]);
    const { instance } = await instantiate(wasm, {});
    const argon2 = new Argon2(instance);
    const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    return (input) => {
      refuseKeyed('@phi-ag/argon2', input);
      // Its password is a string only. Type and version default to Argon2id 1.3.
      return argon2.hash(utf8.decode(input.password), {
        salt: input.salt,
        memoryCost: input.memoryKiB,
        timeCost: input.passes,
        parallelism: input.lanes,
        hashLength: input.tagLength,
      }).hash;
    };
  },
  '@noble/hashes': async () => {
    const { argon2id } = await import('@noble/hashes/argon2.js');
    return (input) =>
      argon2id(input.password, input.salt, {
        m: input.memoryKiB,
        t: input.passes,
        p: input.lanes,
        dkLen: input.tagLength,
        ...(input.secret === undefined ? {} : { key: input.secret }),
        ...(input.associatedData === undefined ? {} : { personalization: input.associatedData }),
      });
  },
};
